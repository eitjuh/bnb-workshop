// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, euint256, externalEuint256} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @notice A vault of cHUSD locked with a password that is stored encrypted on-chain.
/// Guess it with an encrypted guess. Only you learn whether you were right.
/// The right password takes everything in the vault. Nobody else can see who won.
contract CrackTheVault is ZamaBscConfig {
    IERC7984 public immutable token;
    address public immutable owner;
    euint256 private password; // up to 32 characters, packed into 256 bits
    bool public passwordSet;
    mapping(address player => ebool) private results;

    event Guessed(address indexed player);

    error NotOwner();
    error PasswordAlreadySet();
    error PasswordNotSet();

    constructor(IERC7984 token_) {
        token = token_;
        owner = msg.sender;
    }

    /// @notice The owner sets the password once, encrypted on their machine.
    function setPassword(externalEuint256 encryptedPassword, bytes calldata proof) external {
        require(msg.sender == owner, NotOwner());
        require(!passwordSet, PasswordAlreadySet());
        password = FHE.fromExternal(encryptedPassword, proof);
        FHE.allowThis(password); // only this contract may use it: nobody can decrypt it
        passwordSet = true;
    }

    function guess(externalEuint256 encryptedGuess, bytes calldata proof) external {
        require(passwordSet, PasswordNotSet());
        euint256 attempt = FHE.fromExternal(encryptedGuess, proof);

        // Compare without decrypting: the contract never learns the answer either
        ebool cracked = FHE.eq(attempt, password);
        results[msg.sender] = cracked;
        FHE.allowThis(cracked);
        FHE.allow(cracked, msg.sender); // only the player can read their result

        // Pay out the whole vault if cracked, otherwise an encrypted zero. Same transaction either way.
        euint64 payout = FHE.select(cracked, token.confidentialBalanceOf(address(this)), FHE.asEuint64(0));
        FHE.allowTransient(payout, address(token));
        token.confidentialTransfer(msg.sender, payout);

        emit Guessed(msg.sender);
    }

    /// @notice Your latest result (encrypted true/false), as a handle. Decrypt it with the Zama SDK.
    function resultOf(address player) external view returns (ebool) {
        return results[player];
    }
}
